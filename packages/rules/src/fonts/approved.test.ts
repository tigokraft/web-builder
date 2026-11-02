import { describe, expect, it } from "vitest";
import { validateFontsApproved } from "./approved.js";
import { FontsFileSchema, type FontPick, type FontsFile } from "./schema.js";

function pick(id: string, family: string): FontPick {
  return {
    id,
    family,
    fallback: "ui-sans-serif, system-ui, sans-serif",
    files: [],
    license: { id: "OFL-1.1", file: `design/fonts/${id}/OFL.txt` },
  };
}

const fonts: FontsFile = {
  version: 1,
  selection: { heading: pick("inter", "Inter"), body: pick("lora", "Lora") },
  pairing: { score: 80, verdict: "accept", reasons: [] },
  rationale: "test",
  setAt: "2026-11-02T00:00:00.000Z",
};

describe("validateFontsApproved", () => {
  it("returns nothing when fonts.json is absent", () => {
    const tokens = { font: { family: { body: { $value: "Arial", $type: "fontFamily" } } } };
    expect(validateFontsApproved(tokens, null)).toEqual([]);
  });

  it("flags a family outside the selection", () => {
    const tokens = {
      font: {
        family: {
          heading: { $value: "Inter, sans-serif", $type: "fontFamily" },
          body: { $value: "'Arial', sans-serif", $type: "fontFamily" },
        },
      },
    };
    const issues = validateFontsApproved(tokens, fonts);
    expect(issues).toHaveLength(1);
    expect(issues[0]?.rule).toBe("font-not-approved");
    expect(issues[0]?.severity).toBe("error");
    expect(issues[0]?.path).toBe("font.family.body");
  });

  it("accepts approved families case-insensitively", () => {
    const tokens = {
      font: { family: { body: { $value: "lora, serif", $type: "fontFamily" } } },
    };
    expect(validateFontsApproved(tokens, fonts)).toEqual([]);
  });

  it("schema round-trips", () => {
    expect(FontsFileSchema.safeParse(fonts).success).toBe(true);
  });
});
