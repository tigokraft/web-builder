import { describe, expect, it } from "vitest";
import { detectIconLicense, iconLicensePolicy, iconNameFromFile, isLicenseFile, prepareUploadedSvg, spdxFromText } from "../index.js";

const MIT = "MIT License\n\nCopyright (c) 2026 Acme\n\nPermission is hereby granted, free of charge, to any person obtaining a copy";

describe("iconNameFromFile", () => {
  it("makes kebab names from file names", () => {
    expect(iconNameFromFile("icons/ArrowDown_24.svg")).toBe("arrow-down-24");
    expect(iconNameFromFile("HTMLFile.svg")).toBe("html-file");
    expect(iconNameFromFile("chat bubble.SVG")).toBe("chat-bubble");
  });
});

describe("prepareUploadedSvg", () => {
  it("turns the one colour into currentColor and keeps the viewBox", () => {
    const out = prepareUploadedSvg(
      '<?xml version="1.0"?><!-- Generator: Figma --><svg width="24" height="24" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M4 4h16v16H4z" stroke="#1E1E1E" stroke-width="2"/></svg>'
    );
    expect(out.ok).toBe(true);
    if (!out.ok) return;
    expect(out.size).toBe(24);
    expect(out.svg).toBe('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none"><path d="M4 4h16v16H4z" stroke="currentColor" stroke-width="2"/></svg>');
  });

  it("paints a file without a root fill in currentColor", () => {
    const out = prepareUploadedSvg('<svg viewBox="0 0 20 20"><path d="M2 2h16v16H2z"/></svg>');
    expect(out.ok && out.svg).toContain('viewBox="0 0 20 20" fill="currentColor"');
  });

  it("inlines style attributes and class rules", () => {
    const out = prepareUploadedSvg(
      '<svg viewBox="0 0 24 24"><style>.st0{fill:none;stroke:#000;stroke-width:1.5}</style><path class="st0" d="M4 4h16"/><circle style="fill:#000000" cx="12" cy="12" r="2"/></svg>'
    );
    expect(out.ok).toBe(true);
    if (!out.ok) return;
    expect(out.svg).not.toContain("class=");
    expect(out.svg).not.toContain("style");
    expect(out.svg).toContain('stroke="currentColor"');
    expect(out.svg).toContain('stroke-width="1.5"');
    expect(out.svg).toContain('<circle cx="12" cy="12" r="2" fill="currentColor"/>');
  });

  it("refuses multicolour, non-square and unsafe files", () => {
    const two = prepareUploadedSvg('<svg viewBox="0 0 24 24"><path fill="#000" d="M0 0h4v4z"/><path fill="#f00" d="M4 4h4v4z"/></svg>');
    expect(two).toEqual({ ok: false, reason: expect.stringContaining("2 colours") });
    expect(prepareUploadedSvg('<svg viewBox="0 0 24 16"><path d="M0 0h4v4z"/></svg>')).toEqual({ ok: false, reason: expect.stringContaining("not square") });
    expect(prepareUploadedSvg('<svg viewBox="0 0 24 24"><script>alert(1)</script><path d="M0 0h4v4z"/></svg>').ok).toBe(false);
    expect(prepareUploadedSvg('<svg viewBox="0 0 24 24"><path onclick="x()" d="M0 0h4v4z"/></svg>').ok).toBe(false);
    expect(prepareUploadedSvg('<svg viewBox="0 0 24 24"><linearGradient id="g"/><path fill="url(#g)" d="M0 0h4v4z"/></svg>').ok).toBe(false);
    expect(prepareUploadedSvg('<svg viewBox="0 0 24 24"><use href="https://x.test/a.svg#i"/></svg>').ok).toBe(false);
  });

  it("leaves mask colours alone", () => {
    const out = prepareUploadedSvg(
      '<svg viewBox="0 0 24 24"><mask id="m"><rect width="24" height="24" fill="white"/><circle cx="12" cy="12" r="3" fill="black"/></mask><path d="M2 2h20v20H2z" fill="#111" mask="url(#m)"/></svg>'
    );
    expect(out.ok).toBe(true);
    if (!out.ok) return;
    expect(out.svg).toContain('fill="white"');
    expect(out.svg).toContain('fill="currentColor" mask="url(#m)"');
  });
});

describe("license detection", () => {
  it("knows license files", () => {
    expect(isLicenseFile("set/LICENSE")).toBe(true);
    expect(isLicenseFile("LICENCE-MIT.txt")).toBe(true);
    expect(isLicenseFile("license.md")).toBe(true);
    expect(isLicenseFile("licensed-icons/home.svg")).toBe(false);
  });

  it("reads common license texts", () => {
    expect(spdxFromText(MIT)).toBe("MIT");
    expect(spdxFromText("Licensed under https://creativecommons.org/licenses/by-sa/4.0/")).toBe("CC-BY-SA-4.0");
    expect(spdxFromText("Attribution 4.0 International")).toBe("CC-BY-4.0");
    expect(spdxFromText("Apache License\nVersion 2.0, January 2004")).toBe("Apache-2.0");
    expect(spdxFromText("All rights reserved.")).toBeUndefined();
  });

  it("prefers the license file nearest the root", () => {
    const found = detectIconLicense([
      { path: "set/outline/LICENSE", text: "Apache License, Version 2.0" },
      { path: "set/LICENSE.md", text: MIT },
    ]);
    expect(found).toEqual({ id: "MIT", evidence: ["set/LICENSE.md"], file: "set/LICENSE.md" });
  });

  it("falls back to package.json and SPDX headers, else unknown", () => {
    expect(detectIconLicense([{ path: "package.json", text: '{"license":"ISC"}' }]).id).toBe("ISC");
    expect(detectIconLicense([{ path: "a.svg", text: "<!-- SPDX-License-Identifier: CC0-1.0 --><svg/>" }]).id).toBe("CC0-1.0");
    const none = detectIconLicense([{ path: "a.svg", text: "<svg/>" }]);
    expect(none.id).toBe("unknown");
    expect(iconLicensePolicy(none.id).status).toBe("approval");
    expect(iconLicensePolicy(none.id).reason).toBe("the set states no license");
  });
});
