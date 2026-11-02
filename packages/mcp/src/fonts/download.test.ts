import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  buildCss2Url,
  createFontDownloader,
  downloadFontFamily,
  parseFontFaces,
} from "./download.js";
import { fixtureCatalog, makeFont } from "./fixtures.js";

const inter = fixtureCatalog.families.find((f) => f.id === "inter")!;
const WOFF2 = Buffer.concat([Buffer.from("wOF2"), Buffer.from("fake-font-bytes")]);

const INTER_CSS = `/* cyrillic */
@font-face {
  font-family: 'Inter';
  font-style: normal;
  font-weight: 100 900;
  font-display: swap;
  src: url(https://fonts.gstatic.com/s/inter/v20/cyrillic.woff2) format('woff2');
  unicode-range: U+0301, U+0400-045F;
}
/* latin-ext */
@font-face {
  font-family: 'Inter';
  font-style: normal;
  font-weight: 100 900;
  font-display: swap;
  src: url(https://fonts.gstatic.com/s/inter/v20/latin-ext.woff2) format('woff2');
  unicode-range: U+0100-02BA, U+02BD-02C5;
}
/* latin */
@font-face {
  font-family: 'Inter';
  font-style: normal;
  font-weight: 100 900;
  font-display: swap;
  src: url(https://fonts.gstatic.com/s/inter/v20/latin.woff2) format('woff2');
  unicode-range: U+0000-00FF, U+0131;
}
/* latin */
@font-face {
  font-family: 'Inter';
  font-style: italic;
  font-weight: 100 900;
  font-display: swap;
  src: url(https://fonts.gstatic.com/s/inter/v20/latin-italic.woff2) format('woff2');
  unicode-range: U+0000-00FF, U+0131;
}
`;

interface Call {
  url: string;
  userAgent: string | undefined;
}

function mockFetch(
  routes: (url: string) => { status?: number; body?: string | Buffer } | undefined,
  calls: Call[] = []
): typeof fetch {
  return (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    const headers = (init?.headers ?? {}) as Record<string, string>;
    calls.push({ url, userAgent: headers["User-Agent"] });
    const hit = routes(url) ?? { status: 404 };
    const status = hit.status ?? 200;
    return new Response(status === 404 ? null : hit.body ?? "", { status });
  }) as typeof fetch;
}

let tmp: string;
beforeEach(async () => {
  tmp = await mkdtemp(path.join(os.tmpdir(), "fonts-dl-"));
});
afterEach(async () => {
  await rm(tmp, { recursive: true, force: true });
});

describe("buildCss2Url", () => {
  it("lists italic and axes: lowercase tags alphabetically, then uppercase", () => {
    const fraunces = makeFont("fraunces", "Fraunces", {
      axes: [
        { tag: "WONK", min: 0, default: 0, max: 1 },
        { tag: "wght", min: 100, default: 400, max: 900 },
        { tag: "SOFT", min: 0, default: 0, max: 100 },
        { tag: "opsz", min: 9, default: 14, max: 144 },
      ],
    });
    expect(buildCss2Url(fraunces)).toBe(
      "https://fonts.googleapis.com/css2?family=Fraunces:ital,opsz,wght,SOFT,WONK@0,9..144,100..900,0..100,0..1;1,9..144,100..900,0..100,0..1&display=swap"
    );
  });

  it("omits ital when the family has no italic and joins spaces with +", () => {
    const font = makeFont("jetbrains-mono", "JetBrains Mono", {
      styles: [{ weight: 400, italic: false }],
      axes: [{ tag: "wght", min: 100, default: 400, max: 800 }],
    });
    expect(buildCss2Url(font)).toBe(
      "https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@100..800&display=swap"
    );
  });

  it("requests explicit weights for static families", () => {
    const anton = fixtureCatalog.families.find((f) => f.id === "anton")!;
    expect(buildCss2Url(anton)).toBe(
      "https://fonts.googleapis.com/css2?family=Anton:wght@400&display=swap"
    );
    const arvo = makeFont("arvo", "Arvo", {
      axes: [],
      styles: [
        { weight: 400, italic: false },
        { weight: 400, italic: true },
        { weight: 700, italic: false },
        { weight: 700, italic: true },
      ],
    });
    expect(buildCss2Url(arvo)).toBe(
      "https://fonts.googleapis.com/css2?family=Arvo:ital,wght@0,400;0,700;1,400;1,700&display=swap"
    );
  });
});

describe("parseFontFaces", () => {
  it("reads subset labels, style, weight, url and unicode range", () => {
    const faces = parseFontFaces(INTER_CSS);
    expect(faces).toHaveLength(4);
    expect(faces[1]).toEqual({
      subset: "latin-ext",
      style: "normal",
      weight: "100 900",
      url: "https://fonts.gstatic.com/s/inter/v20/latin-ext.woff2",
      unicodeRange: "U+0100-02BA, U+02BD-02C5",
    });
    expect(faces[3]?.style).toBe("italic");
  });
});

describe("createFontDownloader", () => {
  const routes = (url: string) => {
    if (url.startsWith("https://fonts.googleapis.com/css2")) return { body: INTER_CSS };
    if (url.startsWith("https://fonts.gstatic.com/")) return { body: WOFF2 };
    if (url.endsWith("/ofl/inter/OFL.txt")) return { body: "OFL license text" };
    return undefined;
  };

  it("keeps requested subsets, names files deterministically and fetches the license", async () => {
    const calls: Call[] = [];
    const download = createFontDownloader({ fetch: mockFetch(routes, calls) });
    const destDir = path.join(tmp, "design", "fonts", "inter");
    const result = await download(inter, destDir, {
      subsets: ["latin", "latin-ext"],
    });

    expect(result.files).toEqual([
      {
        path: "design/fonts/inter/inter-latin-ext-normal.woff2",
        style: "normal",
        weight: "100 900",
        unicodeRange: "U+0100-02BA, U+02BD-02C5",
      },
      {
        path: "design/fonts/inter/inter-latin-normal.woff2",
        style: "normal",
        weight: "100 900",
        unicodeRange: "U+0000-00FF, U+0131",
      },
      {
        path: "design/fonts/inter/inter-latin-italic.woff2",
        style: "italic",
        weight: "100 900",
        unicodeRange: "U+0000-00FF, U+0131",
      },
    ]);
    expect(result.licenseFile).toBe("design/fonts/inter/OFL.txt");
    expect((await readdir(destDir)).sort()).toEqual([
      "OFL.txt",
      "inter-latin-ext-normal.woff2",
      "inter-latin-italic.woff2",
      "inter-latin-normal.woff2",
    ]);
    expect(await readFile(path.join(destDir, "OFL.txt"), "utf-8")).toBe(
      "OFL license text"
    );
    expect(calls.some((c) => c.url.includes("cyrillic"))).toBe(false);
    const css = calls.find((c) => c.url.includes("css2"));
    expect(css?.userAgent).toContain("Chrome/");
    expect(css?.url).toContain("family=Inter:ital,wght@0,100..900;1,100..900");
    expect(css?.url).toContain("display=swap");
    expect(
      calls.find((c) => c.url.includes("raw.githubusercontent.com"))?.url
    ).toBe("https://raw.githubusercontent.com/google/fonts/test/ofl/inter/OFL.txt");
  });

  it("adds the weight to file names of static families", async () => {
    const css = `/* latin */
@font-face { font-family: 'Arvo'; font-style: normal; font-weight: 400; src: url(https://fonts.gstatic.com/a.woff2) format('woff2'); unicode-range: U+0000-00FF; }
/* latin */
@font-face { font-family: 'Arvo'; font-style: normal; font-weight: 700; src: url(https://fonts.gstatic.com/b.woff2) format('woff2'); unicode-range: U+0000-00FF; }
`;
    const arvo = makeFont("arvo", "Arvo", {
      axes: [],
      styles: [
        { weight: 400, italic: false },
        { weight: 700, italic: false },
      ],
    });
    const download = createFontDownloader({
      fetch: mockFetch((url) =>
        url.includes("css2")
          ? { body: css }
          : url.includes("gstatic")
            ? { body: WOFF2 }
            : url.endsWith("/OFL.txt")
              ? { body: "x" }
              : undefined
      ),
    });
    const result = await download(arvo, path.join(tmp, "design", "fonts", "arvo"), {
      subsets: ["latin"],
    });
    expect(result.files.map((f) => f.path)).toEqual([
      "design/fonts/arvo/arvo-latin-normal-400.woff2",
      "design/fonts/arvo/arvo-latin-normal-700.woff2",
    ]);
  });

  it("falls back through license file names in order", async () => {
    const calls: Call[] = [];
    const ubuntu = makeFont("ubuntu-sans", "Ubuntu Sans", {
      dir: "ufl/ubuntusans",
      license: { id: "UFL-1.0", rfn: [] },
    });
    const download = createFontDownloader({
      fetch: mockFetch((url) => {
        if (url.includes("css2")) return { body: INTER_CSS };
        if (url.includes("gstatic")) return { body: WOFF2 };
        if (url.endsWith("/ufl/ubuntusans/LICENCE.txt")) return { body: "UFL text" };
        return undefined;
      }, calls),
    });
    const result = await download(ubuntu, path.join(tmp, "design", "fonts", "ubuntu-sans"), {
      subsets: ["latin"],
    });
    expect(result.licenseFile).toBe("design/fonts/ubuntu-sans/LICENCE.txt");
    const licenseCalls = calls
      .filter((c) => c.url.includes("raw.githubusercontent.com"))
      .map((c) => c.url.split("/").pop());
    expect(licenseCalls).toEqual(["UFL.txt", "LICENCE.txt"]);
  });

  it("fails clearly when no license file exists", async () => {
    const download = createFontDownloader({
      fetch: mockFetch((url) =>
        url.includes("css2")
          ? { body: INTER_CSS }
          : url.includes("gstatic")
            ? { body: WOFF2 }
            : undefined
      ),
    });
    await expect(
      download(inter, path.join(tmp, "design", "fonts", "inter"), { subsets: ["latin"] })
    ).rejects.toThrow(/license file \(OFL\.txt\) not found for "inter"/);
  });

  it("fails when no requested subset is offered", async () => {
    const download = createFontDownloader({
      fetch: mockFetch((url) => (url.includes("css2") ? { body: INTER_CSS } : undefined)),
    });
    await expect(
      download(inter, path.join(tmp, "design", "fonts", "inter"), { subsets: ["greek"] })
    ).rejects.toThrow(/no greek faces for "Inter"/);
  });

  it("rejects a response that is not WOFF2", async () => {
    const download = createFontDownloader({
      fetch: mockFetch((url) =>
        url.includes("css2")
          ? { body: INTER_CSS }
          : url.includes("gstatic")
            ? { body: "<html>nope</html>" }
            : undefined
      ),
    });
    await expect(
      download(inter, path.join(tmp, "design", "fonts", "inter"), { subsets: ["latin"] })
    ).rejects.toThrow(/not a WOFF2 file/);
  });

  it("retries transient failures with backoff and gives up on client errors", async () => {
    let cssAttempts = 0;
    const sleeps: number[] = [];
    const download = createFontDownloader({
      sleep: async (ms) => {
        sleeps.push(ms);
      },
      fetch: mockFetch((url) => {
        if (url.includes("css2")) {
          cssAttempts++;
          return cssAttempts < 3 ? { status: 503 } : { body: INTER_CSS };
        }
        if (url.includes("gstatic")) return { body: WOFF2 };
        if (url.endsWith("/OFL.txt")) return { body: "x" };
        return undefined;
      }),
    });
    await download(inter, path.join(tmp, "design", "fonts", "inter"), { subsets: ["latin"] });
    expect(cssAttempts).toBe(3);
    expect(sleeps).toEqual([500, 1500]);

    let badAttempts = 0;
    const failing = createFontDownloader({
      sleep: async () => {},
      fetch: mockFetch(() => {
        badAttempts++;
        return { status: 400 };
      }),
    });
    await expect(
      failing(inter, path.join(tmp, "design", "fonts", "inter"), { subsets: ["latin"] })
    ).rejects.toThrow(/HTTP 400/);
    expect(badAttempts).toBe(1);
  });
});

describe.skipIf(process.env["FONTS_LIVE"] !== "1")("live download", () => {
  it("downloads Inter from Google Fonts", async () => {
    const { getFontCatalog } = await import("@design-agent/rules");
    const record = getFontCatalog().families.find((f) => f.id === "inter")!;
    const destDir = path.join(tmp, "design", "fonts", "inter");
    const result = await downloadFontFamily(record, destDir, {
      subsets: ["latin", "latin-ext"],
    });
    expect(result.files.length).toBeGreaterThanOrEqual(4);
    const names = await readdir(destDir);
    expect(names).toContain("OFL.txt");
    for (const file of result.files) {
      const bytes = await readFile(path.join(tmp, file.path));
      expect(bytes.subarray(0, 4).toString("latin1")).toBe("wOF2");
    }
  }, 120_000);
});
