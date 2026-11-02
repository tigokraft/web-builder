import { describe, it, expect } from "vitest";
import type { UploadRecord } from "@design-agent/rules";
import {
  customizationSteps,
  fontStack,
  fontTargets,
  fontsStatusLabel,
  formatSizeAdjust,
  isFontFileName,
  originalFamilyName,
  originalFontFaceCss,
  roleStack,
  servedFontPath,
  specimenPalette,
  uploadLicenseLabel,
  uploadLicenseTone,
} from "./fonts";
import type { FontPick, FontsFile } from "./types";

function pick(id: string, family: string, fallback: string): FontPick {
  return {
    id,
    family,
    fallback,
    files: [{ path: `${id}/${id}.woff2`, style: "normal", weight: "400" }],
    license: { id: "OFL-1.1", file: `${id}/OFL.txt` },
  };
}

function fixture(withMono: boolean): FontsFile {
  return {
    version: 1,
    selection: {
      heading: pick("fraunces", "Fraunces", "Georgia, serif"),
      body: pick("inter", "Inter", "system-ui, sans-serif"),
      ...(withMono
        ? { mono: pick("jetbrains-mono", "JetBrains Mono", "monospace") }
        : {}),
    },
    pairing: { score: 82, verdict: "accept", reasons: [], sizeAdjust: 0.9234 },
    rationale: "Serif headings over a plain sans body.",
    setAt: "2026-11-02T00:00:00.000Z",
  };
}

describe("font specimen helpers", () => {
  it("maps picks to comment targets heading, body and mono", () => {
    expect(fontTargets(fixture(false)).map((t) => t.id)).toEqual([
      "heading",
      "body",
    ]);
    const withMono = fontTargets(fixture(true));
    expect(withMono.map((t) => t.id)).toEqual(["heading", "body", "mono"]);
    expect(withMono[2]?.pick.family).toBe("JetBrains Mono");
    expect(fontTargets(null)).toEqual([]);
  });

  it("builds a quoted family plus fallback stack", () => {
    expect(fontStack(pick("a", "Source Serif 4", "Georgia, serif"))).toBe(
      '"Source Serif 4", Georgia, serif'
    );
    expect(fontStack(pick("a", 'Bad"Name', ""))).toBe('"BadName"');
  });

  it("labels fonts status and rounds size adjust", () => {
    expect(fontsStatusLabel(undefined)).toBe("No fonts yet");
    expect(fontsStatusLabel("changes-requested")).toBe("Changes requested");
    expect(formatSizeAdjust(0.9234)).toBe("0.923");
  });

  it("takes specimen colors from tokens and falls back to neutrals", () => {
    const fallback = specimenPalette(null);
    expect(fallback.light.bg).toBe("#ffffff");

    const palette = specimenPalette({
      color: {
        surface: {
          default: {
            $value: "#fafafa",
            $extensions: { "design-agent": { modes: { dark: "#101010" } } },
          },
        },
        text: { default: { $value: "#222222" } },
      },
    } as never);
    expect(palette.light.bg).toBe("#fafafa");
    expect(palette.light.fg).toBe("#222222");
    expect(palette.dark.bg).toBe("#101010");
    expect(palette.dark.fg).toBe(fallback.dark.fg);
  });
});

describe("customized and uploaded fonts", () => {
  const customized: FontPick = {
    id: "custom:ledger-text",
    family: "Ledger Text",
    fallback: "ui-sans-serif, sans-serif",
    files: [{ path: "design/fonts/custom/ledger-text/ledger-text-normal.woff2", style: "normal", weight: "400 700" }],
    license: { id: "OFL-1.1", file: "design/fonts/custom/ledger-text/OFL.txt" },
    source: "custom",
    customized: {
      from: {
        id: "inter",
        family: "Inter",
        source: "catalog",
        files: [
          { path: "design/fonts/inter/inter-latin-normal.woff2", style: "normal", weight: "100 900", unicodeRange: "U+0000-00FF" },
        ],
      },
      operations: [
        { op: "instance", axes: { wght: { min: 400, max: 700 } } },
        { op: "freeze", features: ["tnum"] },
      ],
      changesFile: "design/fonts/custom/ledger-text/CHANGES.md",
      provenanceFile: "design/fonts/custom/ledger-text/provenance.json",
      customizedAt: "2026-11-02T00:00:00.000Z",
    },
  };
  const fonts: FontsFile = {
    version: 1,
    selection: { heading: customized, body: customized },
    pairing: { score: 80, verdict: "accept", reasons: [] },
    rationale: "r",
    setAt: "2026-11-02T00:00:00.000Z",
  };

  it("switches a role between the customized and the original family", () => {
    expect(originalFamilyName(customized)).toBe("Inter (original)");
    expect(roleStack(customized, "customized")).toBe('"Ledger Text", ui-sans-serif, sans-serif');
    expect(roleStack(customized, "original")).toBe('"Inter (original)", ui-sans-serif, sans-serif');
    const plain = { ...customized, customized: undefined };
    expect(roleStack(plain, "original")).toBe('"Ledger Text", ui-sans-serif, sans-serif');
  });

  it("registers the original files once per customized font", () => {
    const css = originalFontFaceCss(fonts);
    expect(css.match(/@font-face/g)).toHaveLength(1);
    expect(css).toContain('font-family: "Inter (original)"');
    expect(css).toContain('src: url("/fonts/inter/inter-latin-normal.woff2")');
    expect(css).toContain("unicode-range: U+0000-00FF;");
    expect(originalFontFaceCss(null)).toBe("");
  });

  it("lists customization steps", () => {
    expect(customizationSteps(customized)).toEqual(["instance wght=400..700", "freeze tnum"]);
  });

  it("labels upload licenses", () => {
    const upload = {
      license: { id: "proprietary", embeddable: true, modifiable: false },
    } as unknown as UploadRecord;
    expect(uploadLicenseTone(upload)).toBe("confirm");
    expect(uploadLicenseLabel(upload)).toBe("Proprietary: use as-is after the user confirms a web license");
    const blocked = { license: { id: "unknown", embeddable: false, modifiable: false } } as unknown as UploadRecord;
    expect(uploadLicenseLabel(blocked)).toBe("Unknown license: web embedding not allowed");
    const open = { license: { id: "OFL-1.1", embeddable: true, modifiable: true } } as unknown as UploadRecord;
    expect(uploadLicenseTone(open)).toBe("open");
  });

  it("accepts font file names and serves repo paths", () => {
    expect(isFontFileName("Brand-Regular.TTF")).toBe(true);
    expect(isFontFileName("brand.woff")).toBe(false);
    expect(servedFontPath("design/fonts/uploads/acme/acme normal.woff2")).toBe("/fonts/uploads/acme/acme%20normal.woff2");
  });
});
