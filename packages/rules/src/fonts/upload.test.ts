import { describe, expect, it } from "vitest";
import { scorePair } from "./pairing.js";
import { findFont } from "./catalog.js";
import { UploadRecordSchema, uploadPairingFont, uploadUseBlocker } from "./upload.js";
import type { UploadRecord } from "./upload.js";

function makeUpload(overrides: Partial<UploadRecord> = {}): UploadRecord {
  return UploadRecordSchema.parse({
    id: "upload:acme-sans",
    family: "Acme Sans",
    dir: "design/fonts/uploads/acme-sans",
    files: [
      {
        path: "design/fonts/uploads/acme-sans/acme-sans-normal-100-900.woff2",
        original: "design/fonts/uploads/acme-sans/original/AcmeSans.ttf",
        format: "ttf",
        style: "normal",
        weight: "100 900",
        outlines: "truetype",
      },
    ],
    license: {
      id: "proprietary",
      rfn: [],
      evidence: ["name ID 13"],
      modifiable: false,
      embeddable: true,
      fsType: 0,
      warnings: [],
      file: "design/fonts/uploads/acme-sans/LICENSE.txt",
    },
    meta: { class: "neo-grotesque", roles: ["text", "ui"], voice: ["neutral"], notes: "" },
    measured: {
      designer: "Acme",
      version: "Version 1.000",
      axes: [{ tag: "wght", min: 100, default: 400, max: 900 }],
      styles: [{ weight: 400, italic: false }],
      weightRange: [100, 900],
      hasItalic: true,
      metrics: { unitsPerEm: 1000, xHeightRatio: 0.52, capHeightRatio: 0.7, avgCharWidthRatio: 0.5, widthClass: 5 },
      features: ["kern", "tnum"],
      subsets: ["latin"],
    },
    via: "tool",
    uploadedAt: "2026-11-02T00:00:00.000Z",
    ...overrides,
  });
}

describe("uploads", () => {
  it("scores a described upload like a catalog font", () => {
    const body = uploadPairingFont(makeUpload());
    const heading = findFont("fraunces");
    expect(body).not.toBeNull();
    expect(heading).toBeDefined();
    if (!body || !heading) return;
    const pair = scorePair(heading, body, { voice: ["neutral"] });
    expect(pair.gateFailures).toEqual([]);
    expect(pair.score).toBeGreaterThan(0);
  });

  it("has no pairing view until described", () => {
    expect(uploadPairingFont(makeUpload({ meta: null }))).toBeNull();
  });

  it("needs license confirmation for proprietary uploads", () => {
    const upload = makeUpload();
    expect(uploadUseBlocker(upload, false)).toMatch(/licenseConfirmed/);
    expect(uploadUseBlocker(upload, true)).toBeNull();
  });

  it("always blocks fonts that forbid embedding", () => {
    const upload = makeUpload();
    upload.license.embeddable = false;
    expect(uploadUseBlocker(upload, true)).toMatch(/forbids web embedding/);
  });
});
