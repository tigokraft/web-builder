import { describe, expect, it } from "vitest";
import { describeFsType, detectFontLicense, parseReservedFontNames } from "./license.js";

describe("detectFontLicense", () => {
  it("detects OFL from the license description and collects RFNs", () => {
    const d = detectFontLicense({
      copyright: 'Copyright 2010 The Lato Project Authors, with Reserved Font Name "Lato".',
      licenseDescription:
        "This Font Software is licensed under the SIL Open Font License, Version 1.1.",
      licenseUrl: "https://openfontlicense.org",
      fsType: 0,
    });
    expect(d.id).toBe("OFL-1.1");
    expect(d.rfn).toEqual(["Lato"]);
    expect(d.modifiable).toBe(true);
    expect(d.embeddable).toBe(true);
    expect(d.evidence).toContain("name ID 13");
    expect(d.warnings).toEqual([]);
  });

  it("detects Apache and UFL", () => {
    expect(
      detectFontLicense({ licenseUrl: "http://www.apache.org/licenses/LICENSE-2.0" }).id
    ).toBe("Apache-2.0");
    expect(
      detectFontLicense({ licenseDescription: "Licensed under the Ubuntu Font Licence 1.0" }).id
    ).toBe("UFL-1.0");
  });

  it("calls a named non-open license proprietary", () => {
    const d = detectFontLicense({
      copyright: "Copyright 2020 Foundry Inc. All rights reserved.",
      licenseDescription: "Use of this font is subject to the End User License Agreement.",
      fsType: 0x0008,
    });
    expect(d.id).toBe("proprietary");
    expect(d.modifiable).toBe(false);
    expect(d.embeddable).toBe(true);
    expect(d.warnings[0]).toMatch(/cannot be modified/);
  });

  it("returns unknown when the font names no license", () => {
    const d = detectFontLicense({ copyright: "Copyright 2020 Someone" });
    expect(d.id).toBe("unknown");
    expect(d.modifiable).toBe(false);
    expect(d.warnings[0]).toMatch(/names no license/);
  });

  it("marks restricted and bitmap-only proprietary fonts as not embeddable", () => {
    expect(detectFontLicense({ licenseDescription: "EULA", fsType: 0x0002 }).embeddable).toBe(false);
    expect(detectFontLicense({ fsType: 0x0200 }).embeddable).toBe(false);
  });

  it("keeps an OFL font embeddable whatever fsType says", () => {
    const d = detectFontLicense({ licenseDescription: "SIL Open Font License", fsType: 0x0002 });
    expect(d.embeddable).toBe(true);
    expect(d.warnings[0]).toMatch(/informational/);
  });
});

describe("parseReservedFontNames", () => {
  it("reads several quoted names and ignores the license body", () => {
    const text =
      'Copyright (c) 2009 ParaType Ltd, with Reserved Names "PT Sans", "PT Serif" and "ParaType".\n' +
      'Copyright 2011 with Reserved Font Names "PT Sans", "PT Serif" and "ParaType".\n' +
      'SIL OPEN FONT LICENSE Version 1.1\n"Reserved Font Name" refers to any names specified as such';
    expect(parseReservedFontNames(text)).toEqual(["PT Sans", "PT Serif", "ParaType"]);
  });
});

describe("describeFsType", () => {
  it("names each flag", () => {
    expect(describeFsType(0x0104)).toEqual(["preview and print embedding only", "no subsetting"]);
  });
});
