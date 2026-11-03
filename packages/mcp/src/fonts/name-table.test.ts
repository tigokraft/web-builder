import { describe, expect, it } from "vitest";
import {
  buildNameTable,
  familyName,
  forbiddenNameHits,
  getName,
  NAME_ID,
  parseNameTable,
  readNames,
  renameFont,
} from "./name-table.js";
import { readSfnt } from "./sfnt.js";
import { interSubset, interVariant } from "./testfont.js";

describe("name table", () => {
  it("parses and rebuilds the same records", () => {
    const font = readSfnt(interSubset());
    const records = readNames(font);
    expect(familyName(records)).toBe("Inter");
    const rebuilt = parseNameTable(buildNameTable(records));
    expect(rebuilt).toHaveLength(records.length);
    expect(getName(rebuilt, NAME_ID.copyright)).toBe(getName(records, NAME_ID.copyright));
  });

  it("renames every identifying record and keeps license records", () => {
    const font = readSfnt(interSubset());
    const before = readNames(font);
    const records = renameFont(font, {
      newFamily: "Acme Text",
      originalFamily: "Inter",
      forbiddenWords: ["inter"],
      copyrightAddition: "Modifications Copyright 2026 Acme.",
      versionSuffix: "customized with design-agent",
    });
    const after = readNames(font);
    expect(after).toEqual(parseNameTable(buildNameTable(records)));
    expect(getName(after, NAME_ID.family)).toBe("Acme Text");
    expect(getName(after, NAME_ID.postScript)).toBe("AcmeText-Regular");
    expect(getName(after, NAME_ID.fullName)).toBe("Acme Text");
    expect(getName(after, NAME_ID.copyright)).toMatch(/Inter Project Authors[\s\S]*Modifications Copyright 2026 Acme\./);
    expect(getName(after, NAME_ID.version)).toMatch(/; customized with design-agent$/);
    expect(getName(after, NAME_ID.licenseUrl)).toBe(getName(before, NAME_ID.licenseUrl));
    expect(forbiddenNameHits(after, ["inter"])).toEqual([]);
    expect(after.filter((r) => r.nameID === NAME_ID.variationsPostScriptPrefix).every((r) => r.value === "AcmeText")).toBe(true);
  });

  it("builds the unique ID without the original version string", () => {
    const font = readSfnt(interVariant({ 5: "Version 2.015; 2015-08-06; http://www.interfonts.example/" }));
    renameFont(font, {
      newFamily: "Acme Text",
      originalFamily: "Inter",
      forbiddenWords: ["inter"],
      copyrightAddition: "x",
      versionSuffix: "acme-text customized 2026-11-02",
    });
    expect(getName(readNames(font), NAME_ID.uniqueId)).toBe("2.015;acme-text customized 2026-11-02;AcmeText-Regular");
  });

  it("refuses when a forbidden word would survive", () => {
    const font = readSfnt(interSubset());
    expect(() =>
      renameFont(font, {
        newFamily: "Acme Text",
        originalFamily: "Inter",
        forbiddenWords: ["inter", "weight"],
        copyrightAddition: "x",
        versionSuffix: "y",
      })
    ).toThrow(/renaming left original names/);
  });

  it("ignores digit-only forbidden words", () => {
    expect(
      forbiddenNameHits([{ platformID: 3, encodingID: 1, languageID: 0x409, nameID: 3, value: "3.000;Acme" }], ["3"])
    ).toEqual([]);
  });
});
